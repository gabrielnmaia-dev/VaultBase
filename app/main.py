from fastapi import FastAPI

app = FastAPI(title="Notas")


@app.get("/ping")
def ping():
    return {"ok": True}
