FROM postgres:17.6
RUN apt-get update && apt-get install -y --no-install-recommends python3 gnupg ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN groupadd --gid 10001 transport \
    && useradd --uid 10001 --gid 10001 --no-create-home --home-dir /tmp transport
WORKDIR /opt/scrum101
COPY manifest.json kubero_historical.py historical_load.py 0*.sql ./
COPY checks/*.sql ./checks/
COPY upstream/*.sql ./upstream/
COPY kubero-transport/transport.py ./
USER 10001:10001
ENTRYPOINT ["python3", "-B", "/opt/scrum101/transport.py"]
CMD ["idle"]
