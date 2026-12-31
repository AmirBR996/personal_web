import json
import logging
import os
import smtplib
from email.mime.text import MIMEText
from typing import AsyncGenerator

from dotenv import load_dotenv
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel


from main import agent_graph

load_dotenv()
logger = logging.getLogger(__name__)

app = FastAPI(title="Amir's Portfolio & Voice AI Agent Backend")

app.mount("/static", StaticFiles(directory="static"), name="static")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    question: str
    thread_id: str = "default_user"


class HireRequest(BaseModel):
    name: str
    email: str
    message: str

@app.get("/")
async def serve_index():
    return FileResponse("index.html")


@app.get("/sitemap.xml")
async def serve_sitemap():
    return FileResponse("sitemap.xml", media_type="application/xml")


@app.get("/robots.txt")
async def serve_robots():
    return FileResponse("robots.txt", media_type="text/plain")


@app.post("/api/hire")
async def hire(request: HireRequest):
    gmail = os.getenv("GMAIL")
    password = os.getenv("GMAIL_PASSWORD")
    if not gmail or not password:
        return JSONResponse(
            status_code=503,
            content={"detail": "Email service is not configured. Set GMAIL and GMAIL_PASSWORD."},
        )

    subject = f"New Hire Inquiry from {request.name}"
    body = f"Name: {request.name}\nEmail: {request.email}\n\n{request.message}"

    msg = MIMEText(body)
    msg["Subject"] = subject
    msg["From"] = gmail
    msg["To"] = gmail
    msg["Reply-To"] = request.email

    try:
        with smtplib.SMTP_SSL("smtp.gmail.com", 465) as server:
            server.login(gmail, password)
            server.send_message(msg)
    except Exception:
        logger.exception("Failed to send hire inquiry email")
        return JSONResponse(
            status_code=502,
            content={"detail": "Failed to send your message. Please try again later."},
        )

    return {"detail": "Message sent successfully."}


async def stream_agent_updates(question: str, thread_id: str) -> AsyncGenerator[str, None]:
    if not os.getenv("GROQ_API_KEY"):
        yield f"data: {json.dumps({'error': 'Chatbot is not configured. Set GROQ_API_KEY in the deployment environment.'})}\n\n"
        yield "data: [DONE]\n\n"
        return

    config = {"configurable": {"thread_id": thread_id}}
    initial_state = {"question": question}
    try:
        async for chunk, metadata in agent_graph.astream(
            initial_state, config=config, stream_mode="messages"
        ):
            if metadata.get("langgraph_node") in ["generate_answer", "general_chat"]:
                token = getattr(chunk, "content", "")
                if token:
                    yield f"data: {json.dumps({'token': token})}\n\n"
    except Exception:
        logger.exception("Chat response generation failed")
        yield f"data: {json.dumps({'error': 'The assistant is temporarily unavailable. Please try again later.'})}\n\n"

    yield "data: [DONE]\n\n"


@app.post("/api/chat/stream")
async def chat_stream(request: ChatRequest):
    return StreamingResponse(
        stream_agent_updates(request.question, request.thread_id),
        media_type="text/event-stream",
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)