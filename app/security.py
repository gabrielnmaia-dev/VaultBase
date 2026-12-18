import secrets

from fastapi import FastAPI, Request
from fastapi.responses import Response


def add_token_authentication(app: FastAPI, api_token: str | None) -> None:
    """Exige um Bearer token em toda rota quando o sidecar fornece um segredo."""
    if api_token is None:
        return

    @app.middleware("http")
    async def require_api_token(request: Request, call_next) -> Response:
        authorization = request.headers.get("authorization", "")
        scheme, separator, supplied_token = authorization.partition(" ")
        valid = (
            separator == " "
            and scheme.lower() == "bearer"
            # compare_digest evita que o tempo da comparação vaze o token.
            and secrets.compare_digest(supplied_token, api_token)
        )
        if not valid:
            # Resposta vazia e igual para token ausente/errado: não damos pistas.
            return Response(status_code=401)
        return await call_next(request)
