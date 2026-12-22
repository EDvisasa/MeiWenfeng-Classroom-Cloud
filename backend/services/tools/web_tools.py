"""[Web] Public internet search and URL Markdown extraction tools."""
from backend.services.tools.base import AgentTool


class WebSearchTool(AgentTool):
    name = "web_search"
    description = "[Web] Search the public internet using DuckDuckGo to find recent facts or information."
    parameters_schema = {
        "type": "object",
        "properties": {
            "query": {
                "type": "string",
                "description": "The search query."
            }
        },
        "required": ["query"]
    }

    def execute(self, params: dict) -> str:
        query = params.get("query", "")
        if not query:
            return "[Error] query is required."

        try:
            try:
                from duckduckgo_search import DDGS
            except ImportError:
                from ddgs import DDGS

            with DDGS() as ddgs:
                results = list(ddgs.text(query, max_results=3))

            if not results:
                return f"[Result] No web results found for query: {query}"

            formatted_results = []
            for idx, res in enumerate(results, 1):
                title = res.get("title", "No Title")
                href = res.get("href", "No URL")
                body = res.get("body", "No Body")
                formatted_results.append(f"Result {idx}:\nTitle: {title}\nURL: {href}\nSnippet: {body}\n")

            final_output = "\n".join(formatted_results)
            if len(final_output) > 2000:
                final_output = final_output[:2000] + "\n...[Truncated]"

            return final_output

        except ImportError:
            return "[Error] ddgs package is not installed. Please run pip install ddgs."
        except Exception as e:
            return f"[Error] Web search failed: {str(e)}. (Consider trying a different query or waiting a bit)."


class ReadUrlContentTool(AgentTool):
    name = "read_url_content"
    description = "[Web] Read and extract clean Markdown from a public URL (useful for documentation or articles)."
    parameters_schema = {
        "type": "object",
        "properties": {
            "url": {
                "type": "string",
                "description": "The URL of the webpage to read."
            },
            "start_line": {
                "type": "string",
                "description": "Optional start line number for pagination."
            },
            "end_line": {
                "type": "string",
                "description": "Optional end line number for pagination."
            }
        },
        "required": ["url"]
    }

    def execute(self, params: dict) -> str:
        url = params.get("url", "")
        if not url:
            return "[Error] url is required."

        start_line = params.get("start_line")
        end_line = params.get("end_line")

        try:
            if start_line is not None:
                start_line = int(start_line)
            if end_line is not None:
                end_line = int(end_line)
        except ValueError:
            return "[Error] start_line and end_line must be integers."

        try:
            import httpx
            try:
                from bs4 import BeautifulSoup
            except ImportError:
                return "[Error] beautifulsoup4 package is not installed. Please run pip install beautifulsoup4."
            try:
                import markdownify
            except ImportError:
                return "[Error] markdownify package is not installed. Please run pip install markdownify."

            headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
            }

            from backend.services.http_client import should_trust_env
            with httpx.Client(timeout=15.0, follow_redirects=True, trust_env=should_trust_env(url)) as client:
                response = client.get(url, headers=headers)
                response.raise_for_status()
                html_content = response.text

            soup = BeautifulSoup(html_content, "html.parser")
            for element in soup(["script", "style", "nav", "footer", "header", "aside"]):
                element.decompose()

            clean_html = str(soup)
            md_content = markdownify.markdownify(clean_html, heading_style="ATX").strip()

            lines = md_content.split("\n")
            total_lines = len(lines)

            if total_lines == 0:
                return f"[Result] URL fetched but no readable content was extracted: {url}"

            s = 1 if start_line is None else max(1, start_line)
            e = total_lines if end_line is None else min(total_lines, end_line)

            if s > total_lines:
                return f"[Error] start_line ({s}) is beyond the end of content ({total_lines} lines)."

            if e < s:
                return f"[Error] end_line ({e}) cannot be before start_line ({s})."

            sliced_lines = lines[s - 1:e]

            if len(sliced_lines) > 800:
                content = "\n".join(sliced_lines[:800])
                return content + f"\n\n[Warning: Webpage content truncated at 800 lines. Total length is {total_lines} lines. 👉 To read more, call this tool again with <start_line>{s + 800}</start_line>]"

            return "\n".join(sliced_lines)

        except httpx.HTTPStatusError as e:
            return f"[Error] HTTP error occurred: {e.response.status_code} - {e.response.reason_phrase}"
        except httpx.RequestError as e:
            return f"[Error] Request error occurred: {str(e)}"
        except Exception as e:
            return f"[Error] Failed to read URL: {str(e)}"
