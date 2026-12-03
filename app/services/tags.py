import sqlite3


def list_tags(conn: sqlite3.Connection) -> list[str]:
    return [
        row["tag"]
        for row in conn.execute("SELECT DISTINCT tag FROM tags ORDER BY tag")
    ]
