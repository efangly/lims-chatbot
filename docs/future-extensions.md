# Future extensions

This document collects extension points that the Phase 4 LangGraph chat
graph is expected to leave room for, per the migration plan
(`ai-chatbot-groovy-spindle.md`, Phase 6). Phase 3 (this repo's current
state) has no chat graph yet, so these sections are placeholders.

## RAG retrieval node

TBD once the chatbot graph exists (Phase 4). Expected shape (per the
migration plan): a `retrieve` node inserted before the `agent` node in the
StateGraph, populating a `retrievedContext?: Document[]` field on the graph
state, without requiring a restructure of the rest of the graph.

## Persistent conversation memory

TBD once the chatbot graph exists (Phase 4). Phase 4 uses an in-memory
`MemorySaver` checkpointer only; swapping in a persistent (Postgres/Redis)
checkpointer is deferred to a later phase and should be a drop-in
replacement behind the same injected checkpointer factory.
