import re
import sqlite3

# Palavras no sentido do FTS5 unicode61: letras/números/underscore, com acentos.
WORD_RE = re.compile(r"\w+", re.UNICODE)


def build_match_query(q: str) -> str | None:
    """Converte texto livre em consulta FTS5 segura; None se não houver palavra.

    Cada palavra vira um termo entre aspas duplas (assim símbolos como +, -, : e
    aspas não viram operadores do FTS5) e a última recebe ``*`` para prefixo.
    Palavras são combinadas com espaço, que o FTS5 interpreta como AND.
    """
    words = WORD_RE.findall(q)
    if not words:
        return None
    terms = [f'"{word}"' for word in words]
    terms[-1] += "*"
    return " ".join(terms)


def search_notes(
    conn: sqlite3.Connection,
    q: str,
    tag: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> list[sqlite3.Row]:
    match = build_match_query(q)
    if match is None:
        # Consulta só com símbolos/espaços: resultado vazio, não erro.
        return []

    # Sempre parametrizado: entrada do usuário nunca é concatenada no SQL.
    sql = """
        SELECT n.path, n.title,
               snippet(notes_fts, 2, '', '', '…', 30) AS snippet,
               bm25(notes_fts, 0.0, 5.0, 1.0) AS score
        FROM notes_fts
        JOIN notes AS n ON n.rowid = notes_fts.rowid
        WHERE notes_fts MATCH ?
    """
    params: list[object] = [match]
    if tag is not None:
        sql += """
          AND EXISTS (
              SELECT 1 FROM tags AS t
              WHERE t.note_path = n.path AND t.tag = ?
          )
        """
        params.append(tag)
    sql += " ORDER BY score, n.path LIMIT ? OFFSET ?"
    params.extend([limit, offset])
    return conn.execute(sql, params).fetchall()
