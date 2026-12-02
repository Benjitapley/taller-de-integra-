"""Entrega al menos una vez de eventos persistidos, desacoplada del transporte."""
from typing import Protocol

from backend.service_runtime.delivery import DeliveryFailure

class Outbox(Protocol):
    def pending_events(self): ...
    def delivered(self, event_key): ...
    def defer_notification(self, event_key, delay): ...

class Notifications(Protocol):
    def send(self, event): ...

def dispatch(repository: Outbox, notifications: Notifications):
    delivered = 0
    for event in repository.pending_events():
        try:
            notifications.send(event)
            repository.delivered(event["event_key"])
            delivered += 1
        except DeliveryFailure as error:
            repository.defer_notification(event["event_key"], error.delay)
    return delivered
