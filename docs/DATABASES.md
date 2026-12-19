# Databases no VaultBase (formato `.vbase`)

Uma **database** no VaultBase é um arquivo YAML com extensão `.vbase` salvo em
qualquer pasta não oculta da sua vault (por exemplo, `Projetos.vbase` ou
`Bases/Projetos.vbase`).

Cada **linha** da database continua sendo uma nota `.md` comum — as propriedades
são o frontmatter YAML dessa nota. O arquivo `.vbase` **não é uma nota** e não
aparece na busca full-text nem no grafo de links.

## Exemplo completo

```yaml
name: Projetos
source:
  folder: Projetos/
  where:
    tag: projeto
properties:
  status:
    type: select
    options: [ideia, fazendo, pausado, feito]
  prazo:
    type: date
  prioridade:
    type: number
  ativo:
    type: checkbox
  cliente:
    type: relation
views:
  - id: tabela
    name: Tabela
    type: table
    columns: [title, status, prazo, prioridade, cliente]
    sort: [{prop: prazo, dir: asc}]
    filter: null
  - id: kanban
    name: Kanban
    type: board
    group_by: status
  - id: agenda
    name: Agenda
    type: calendar
    date_prop: prazo
```

## Campos principais

### `name` (opcional)
Nome exibido na interface. Se omitido, usa o nome do arquivo sem `.vbase`.

### `source`
Define quais notas pertencem à database:
- `folder`: prefixo de pasta relativo à vault (ex.: `Projetos/`). Se omitido,
  considera toda a vault.
- `where`: condições extras (ex.: `tag: projeto` ou uma árvore `and`/`or`). Ao
  criar uma nova linha pela UI, o VaultBase preenche automaticamente a tag e as
  chaves simples de `where` para que a nota pertença à database.

### `properties`
Declara os tipos das propriedades (os tipos ficam no `.vbase`, **não** repetidos
em cada nota):

| Tipo | Uso |
| --- | --- |
| `text` | Texto livre |
| `number` | Número (inteiro ou decimal) |
| `checkbox` | Booleano (`true`/`false`, `sim`/`não`) |
| `date` | Data ISO (`YYYY-MM-DD` ou ISO completo com hora) |
| `select` | Escolha única entre `options` |
| `multi_select` | Lista de escolhas entre `options` |
| `url` | Link `http://`, `https://` ou `mailto:` |
| `relation` | Wikilink para outra nota |
| `list` | Lista genérica |

Se uma nota tiver um valor que não casa com o tipo declarado, a UI exibe o selo
**inválido** com o valor cru sem quebrar a tabela.

Propriedades que não estiverem declaradas no `.vbase` têm o tipo inferido a
partir do YAML (`bool → checkbox`, `número → number`, `data → date`,
`lista → list`, resto `→ text`).

#### Relações (`relation`)
O VaultBase **lê** tanto `"[[Cliente A]]"` (string entre aspas) quanto
`[[Cliente A]]` (que o YAML interpreta como lista aninhada). Ao **escrever**, o
VaultBase sempre grava a string entre aspas (`"[[Cliente A]]"`).

### Pseudo-propriedades embutidas
Disponíveis para colunas, filtros e ordenação:
- `title`: título da nota
- `path`: caminho relativo (`.md`)
- `folder`: pasta da nota (ex.: `Projetos/`)
- `tags`: lista de tags
- `updated`: data/hora de atualização do arquivo

### `views`
Lista de visualizações exibidas em abas:
- `type: table`: colunas (`columns`), ordenação (`sort`) e filtro (`filter`).
- `type: board`: Kanban agrupado por uma propriedade `select` (`group_by`).
  Inclui automaticamente a coluna **Sem valor**.
- `type: calendar`: grade mensal posicionada por uma propriedade `date`
  (`date_prop`).

## Filtros em árvore

Os filtros aceitam `and`, `or` e folhas `{ prop, op, value }`:

```yaml
filter:
  and:
    - prop: status
      op: neq
      value: feito
    - or:
        - prop: prioridade
          op: gte
          value: 3
        - prop: prazo
          op: before
          value: "2026-06-01"
```

Operadores aceitos: `eq`, `neq`, `contains`, `not_contains`, `gt`, `gte`, `lt`,
`lte`, `before`, `after`, `in`, `is_empty`, `is_not_empty`.

## Erros no `.vbase`

Se um arquivo `.vbase` tiver YAML quebrado ou campos inválidos, o indexador
**não** para. A database aparece na barra lateral com um ícone de aviso e, ao
abri-la, o VaultBase lista os erros encontrados para facilitar a correção.
