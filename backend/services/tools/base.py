"""Base interface for all agent tools."""


class AgentTool:
    name: str = ""
    description: str = ""
    parameters_schema: dict = {}
    is_safe: bool = True

    def execute(self, params: dict) -> str:
        raise NotImplementedError()
