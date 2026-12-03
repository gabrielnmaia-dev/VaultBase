from fastapi import APIRouter

from app.api.schemas import Health

router = APIRouter(tags=["health"])


@router.get("/health", response_model=Health)
def health() -> dict:
    return {"status": "ok"}
