# Meko notes

These notes come from the official Meko docs.
They were read on 26 Dec 2026.

## What Meko gives us

1. One datapack holds the memory for one project.
2. Every agent that shares the datapack can read what the others saved.
3. The name of the agent shows who wrote a memory.
4. That name does not hide memories from other agents.
5. A private memory can later be promoted so the whole team can use it.
6. Promotion needs an owner or a maintainer, so this build never promotes on its own.

## How we connect

1. Agents connect to one MCP endpoint at https://mcp.mekodata.ai/mcp
2. The API key comes from Settings under API Keys.
3. memory_add saves one fact.
4. memory_search finds saved facts.
5. context_search looks across memory, documents and past chats at once.
6. The REST API manages datapacks at https://api.mekodata.ai/api/v1
7. REST calls need a Bearer key and a `User-Agent` header.
8. Memory add and memory search stay on MCP, not on REST.

## What this build does

1. The bill agent saves bills and customer habits with memory_add.
2. The stock agent finds those bills with memory_search.
3. The reminder agent finds the bill and the correction with memory_search.
4. All three use the same datapack id.
5. Facts travel inside the memory text, so a record reads the same in Meko and in the local store.

## Still to prove live

1. One run with a real key.
2. One datapack made for this shop.
3. One trace saved from that live run for the demo video.

## Sources

1. https://docs.mekodata.ai/reference/mcp-server/
2. https://docs.mekodata.ai/reference/datapack-api/
3. https://docs.mekodata.ai/concepts/memory/
4. https://docs.mekodata.ai/concepts/datapacks/
5. https://www.hackerearth.com/lp/challenges/contextcon
