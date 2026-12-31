from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="RVM Gateway", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

@app.get("/")
def read_root():
    return {"status": "online", "service": "RVM Gateway"}

@app.post("/api/save")
async def save_entity():
    # Legacy public Git persistence is retired; current writes use Supabase DAV/RLS.
    raise HTTPException(status_code=410, detail="Legacy persistence retired")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
