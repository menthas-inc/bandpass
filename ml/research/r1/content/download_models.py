from sentence_transformers import SentenceTransformer
for m in ("sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2", "sentence-transformers/all-MiniLM-L6-v2"):
    s = SentenceTransformer(m, device="cpu"); print(m, s.get_sentence_embedding_dimension())
