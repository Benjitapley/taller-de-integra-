"""Clasificación segura de fallos de entrega para outboxes durables."""
from .contracts import DependencyUnavailable


class DeliveryFailure(DependencyUnavailable):
    def __init__(self, reason):
        self.reason = reason
        self.delay = 15 if reason in {"timeout", "transport", "unavailable", "response"} else 300
        super().__init__()


def response_failure(status):
    if status in {408, 425, 429} or status >= 500:
        return DeliveryFailure("unavailable")
    return DeliveryFailure({
        401: "authentication",
        403: "authorization",
        409: "conflict",
    }.get(status, "rejected"))
