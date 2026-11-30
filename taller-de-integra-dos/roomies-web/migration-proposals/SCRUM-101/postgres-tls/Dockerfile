FROM postgres:17.6

ENV PGDATA=/var/lib/postgresql/data/pgdata \
    TLS_REQUIRED=true

RUN rm -rf /var/run/postgresql && ln -s /tmp/postgresql-run /var/run/postgresql
COPY --chmod=0755 tls-entrypoint.sh /usr/local/bin/tls-entrypoint.sh

EXPOSE 5432
ENTRYPOINT ["tls-entrypoint.sh"]
CMD ["postgres"]
