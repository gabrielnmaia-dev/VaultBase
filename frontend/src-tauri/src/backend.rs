use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    path::{Path, PathBuf},
    sync::{
        Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_shell::{
    ShellExt,
    process::{CommandChild, CommandEvent},
};

const STARTUP_TIMEOUT: Duration = Duration::from_secs(20);
const STOP_TIMEOUT: Duration = Duration::from_secs(4);

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackendInfo {
    pub base_url: String,
    pub token: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct BackendExited {
    code: Option<i32>,
    signal: Option<i32>,
}

struct RunningBackend {
    child: CommandChild,
    generation: u64,
}

#[derive(Default)]
pub struct BackendState {
    // Só uma troca/parada de vault por vez; o lock do processo não fica preso
    // durante o health check nem durante o wait do sistema operacional.
    operation: Mutex<()>,
    current: Mutex<Option<RunningBackend>>,
    next_generation: AtomicU64,
}

pub fn manage(app: &AppHandle) {
    app.manage(BackendState::default());
}

fn lock_error() -> String {
    "O estado interno do backend está indisponível.".to_string()
}

#[tauri::command]
pub async fn start_backend(app: AppHandle, vault_path: String) -> Result<BackendInfo, String> {
    tauri::async_runtime::spawn_blocking(move || start_backend_sync(&app, &vault_path))
        .await
        .map_err(|error| format!("Falha ao aguardar a inicialização do backend: {error}"))?
}

fn start_backend_sync(app: &AppHandle, vault_path: &str) -> Result<BackendInfo, String> {
    let state = app.state::<BackendState>();
    let _operation = state.operation.lock().map_err(|_| lock_error())?;
    stop_current(app)?;

    let vault = validate_vault(vault_path)?;
    let token = generate_token()?;
    let port = free_port()?;
    let base_url = format!("http://127.0.0.1:{port}");
    let db_path = database_path(app, &vault)?;
    let log_path = backend_log_path(app)?;
    let log_file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log_path)
        .map_err(|error| format!("Não foi possível abrir o log do backend: {error}"))?;

    let command = app
        .shell()
        .sidecar("vaultbase-backend")
        .map_err(|error| format!("Sidecar não encontrado ou não permitido: {error}"))?
        .env("VAULT_PATH", &vault)
        .env("DB_PATH", &db_path)
        .env("PORT", port.to_string())
        .env("API_TOKEN", &token)
        .env("WATCHER_POLLING", "0")
        // O sidecar monitora o app para não virar órfão se o processo Tauri
        // for morto sem passar pelo RunEvent::Exit.
        .env("PARENT_PID", std::process::id().to_string())
        // O fallback de kill encerra também o filho do bootloader onefile.
        .set_process_group(true)
        .kill_on_drop(true);
    let (events, child) = command
        .spawn()
        .map_err(|error| format!("Não foi possível iniciar o sidecar: {error}"))?;
    let generation = state.next_generation.fetch_add(1, Ordering::Relaxed) + 1;
    let pid = child.pid();
    {
        let mut current = state.current.lock().map_err(|_| lock_error())?;
        *current = Some(RunningBackend { child, generation });
    }
    monitor_backend(app.clone(), events, log_file, generation, pid);

    if let Err(error) = wait_for_health(app, &base_url, &token, generation, &log_path) {
        stop_current(app)?;
        return Err(error);
    }
    Ok(BackendInfo { base_url, token })
}

#[tauri::command]
pub async fn stop_backend(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || stop_backend_sync(&app))
        .await
        .map_err(|error| format!("Falha ao aguardar o encerramento do backend: {error}"))?
}

pub fn stop_backend_sync(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<BackendState>();
    let _operation = state.operation.lock().map_err(|_| lock_error())?;
    stop_current(app)
}

fn stop_current(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<BackendState>();
    let running = state
        .current
        .lock()
        .map_err(|_| lock_error())?
        .take();
    let Some(running) = running else {
        return Ok(());
    };

    let pid = running.child.pid();
    // SIGTERM (Unix) permite ao Uvicorn concluir o lifespan (Observer,
    // timers e DB). No Windows não existe SIGTERM nativo: usa-se
    // taskkill /F /T /PID, que encerra o processo e toda a árvore de
    // filhos (incluindo o bootloader filho do PyInstaller onefile), sem
    // deixar órfãos.
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("taskkill")
            .args(["/F", "/T", "/PID", &pid.to_string()])
            .status();
        // Após o taskkill, aguarda o processo sair (ou o tempo limite).
        let deadline = Instant::now() + STOP_TIMEOUT;
        while process_exists(pid) && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(50));
        }
        running
            .child
            .kill()
            .map_err(|error| format!("Não foi possível encerrar o sidecar: {error}"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let pid = pid as libc::pid_t;
        // SIGTERM permite ao Uvicorn concluir o lifespan (Observer, timers e DB).
        unsafe {
            libc::kill(pid, libc::SIGTERM);
        }
        let pid_u32 = pid.try_into().unwrap_or(0);
        let deadline = Instant::now() + STOP_TIMEOUT;
        while process_exists(pid_u32) && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(50));
        }
        // kill() aguarda/reapa o filho e, com process_group, também elimina um
        // eventual filho do PyInstaller que não tenha respondido ao SIGTERM.
        running
            .child
            .kill()
            .map_err(|error| format!("Não foi possível encerrar o sidecar: {error}"))
    }
}

fn process_exists(pid: u32) -> bool {
    #[cfg(target_os = "windows")]
    {
        // No Windows, verifica se o PID ainda existe consultando o SO.
        // taskkill já foi enviado; se o processo sumiu, consideramos encerrado.
        let output = std::process::Command::new("tasklist")
            .args(["/FI", &format!("PID eq {pid}"), "/FO", "CSV"])
            .output();
        match output {
            Ok(out) => {
                let text = String::from_utf8_lossy(&out.stdout);
                // O cabeçalho + uma linha de dados = processo ainda vivo.
                text.lines().count() > 1
            }
            Err(_) => false,
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let pid = pid as libc::pid_t;
        unsafe { libc::kill(pid, 0) == 0 }
    }
}

fn monitor_backend(
    app: AppHandle,
    mut events: tauri::async_runtime::Receiver<CommandEvent>,
    mut log_file: File,
    generation: u64,
    pid: u32,
) {
    tauri::async_runtime::spawn(async move {
        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Stdout(line) | CommandEvent::Stderr(line) => {
                    let _ = log_file.write_all(&line);
                    let _ = log_file.write_all(b"\n");
                    let _ = log_file.flush();
                }
                CommandEvent::Error(error) => {
                    let _ = writeln!(log_file, "Erro ao ler o sidecar (pid {pid}): {error}");
                }
                CommandEvent::Terminated(payload) => {
                    let _ = writeln!(
                        log_file,
                        "Sidecar (pid {pid}) encerrou: código={:?}, sinal={:?}",
                        payload.code, payload.signal
                    );
                    let state = app.state::<BackendState>();
                    let unexpected = {
                        let mut current = match state.current.lock() {
                            Ok(current) => current,
                            Err(_) => return,
                        };
                        if current
                            .as_ref()
                            .is_some_and(|running| running.generation == generation)
                        {
                            current.take()
                        } else {
                            None
                        }
                    };
                    if let Some(running) = unexpected {
                        // Se o pai morreu sozinho, o grupo ainda pode conter o
                        // filho extraído pelo onefile. Não deixar esse órfão.
                        let _ = running.child.kill();
                        let _ = app.emit(
                            "backend-exited",
                            BackendExited {
                                code: payload.code,
                                signal: payload.signal,
                            },
                        );
                    }
                }
                _ => {}
            }
        }
    });
}

fn validate_vault(vault_path: &str) -> Result<PathBuf, String> {
    let path = Path::new(vault_path);
    let canonical = path.canonicalize().map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            format!("A pasta da vault não existe: {vault_path}")
        } else {
            format!("Não foi possível acessar a pasta da vault: {error}")
        }
    })?;
    if !canonical.is_dir() {
        return Err(format!("O caminho escolhido não é uma pasta: {vault_path}"));
    }
    fs::read_dir(&canonical).map_err(|error| {
        format!(
            "Não foi possível ler a pasta da vault. Verifique as permissões: {error}"
        )
    })?;
    Ok(canonical)
}

fn generate_token() -> Result<String, String> {
    let mut bytes = [0_u8; 32];
    getrandom::fill(&mut bytes)
        .map_err(|error| format!("Não foi possível gerar o token local: {error}"))?;
    // Hex evita problemas de transporte em header/ambiente; 32 bytes = 64 chars.
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn free_port() -> Result<u16, String> {
    // Há uma pequena corrida entre liberar e o sidecar escutar; o health check
    // detecta falha de bind e encerra o processo em vez de usar outra API.
    TcpListener::bind(("127.0.0.1", 0))
        .map(|listener| listener.local_addr().map(|address| address.port()))
        .map_err(|error| format!("Não foi possível escolher uma porta local: {error}"))?
        .map_err(|error| format!("Não foi possível ler a porta local: {error}"))
}

fn database_path(app: &AppHandle, vault: &Path) -> Result<PathBuf, String> {
    let indexes = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Não foi possível localizar os dados do app: {error}"))?
        .join("indexes");
    fs::create_dir_all(&indexes)
        .map_err(|error| format!("Não foi possível criar o diretório de índices: {error}"))?;
    Ok(indexes.join(format!("{}.db", stable_path_hash(vault))))
}

fn stable_path_hash(path: &Path) -> String {
    // FNV-1a 64 bits: hash estável sem uma dependência criptográfica. Serve
    // apenas para nomear índices; o caminho canônico evita variações triviais.
    let mut hash = 0xcbf29ce484222325_u64;
    for byte in path.as_os_str().as_encoded_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

fn backend_log_path(app: &AppHandle) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_log_dir()
        .map_err(|error| format!("Não foi possível localizar os logs do app: {error}"))?;
    fs::create_dir_all(&directory)
        .map_err(|error| format!("Não foi possível criar o diretório de logs: {error}"))?;
    Ok(directory.join("backend.log"))
}

fn wait_for_health(
    app: &AppHandle,
    base_url: &str,
    token: &str,
    generation: u64,
    log_path: &Path,
) -> Result<(), String> {
    let port = base_url
        .rsplit_once(':')
        .and_then(|(_, port)| port.parse::<u16>().ok())
        .ok_or_else(|| "A URL interna do backend é inválida.".to_string())?;
    let deadline = Instant::now() + STARTUP_TIMEOUT;
    while Instant::now() < deadline {
        let state = app.state::<BackendState>();
        let still_running = state
            .current
            .lock()
            .map_err(|_| lock_error())?
            .as_ref()
            .is_some_and(|running| running.generation == generation);
        if !still_running {
            return Err(format!(
                "O sidecar encerrou durante a inicialização. Consulte {}.",
                log_path.display()
            ));
        }
        if health_request(port, token).unwrap_or(false) {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Err(format!(
        "O backend não respondeu em 20 segundos. Consulte {}.",
        log_path.display()
    ))
}

fn health_request(port: u16, token: &str) -> std::io::Result<bool> {
    let address = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    let mut stream = TcpStream::connect_timeout(&address, Duration::from_millis(500))?;
    stream.set_read_timeout(Some(Duration::from_millis(500)))?;
    stream.set_write_timeout(Some(Duration::from_millis(500)))?;
    // HTTP mínimo apenas em loopback: evita puxar reqwest/TLS para uma linha de
    // status. O token vai no header e nunca é escrito no log.
    write!(
        stream,
        "GET /health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {token}\r\nConnection: close\r\n\r\n"
    )?;
    let mut response = Vec::new();
    stream.read_to_end(&mut response)?;
    let status_line = response
        .split(|byte| *byte == b'\n')
        .next()
        .unwrap_or_default();
    Ok(status_line
        .split(|byte| *byte == b' ')
        .nth(1)
        .is_some_and(|status| status == b"200"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_has_32_random_bytes_in_hex() {
        let first = generate_token().unwrap();
        let second = generate_token().unwrap();
        assert_eq!(first.len(), 64);
        assert!(first.bytes().all(|byte| byte.is_ascii_hexdigit()));
        assert_ne!(first, second);
    }

    #[test]
    fn path_hash_is_stable_and_distinguishes_vaults() {
        let first = stable_path_hash(Path::new("/tmp/vault-a"));
        assert_eq!(first, stable_path_hash(Path::new("/tmp/vault-a")));
        assert_ne!(first, stable_path_hash(Path::new("/tmp/vault-b")));
        assert_eq!(first.len(), 16);
    }

    #[test]
    fn missing_vault_has_clear_error() {
        let error = validate_vault("/caminho/que/nao/existe/vaultbase").unwrap_err();
        assert!(error.contains("não existe"));
    }
}
