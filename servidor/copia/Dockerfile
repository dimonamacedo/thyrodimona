# Cópia de segurança do banco de laudos: restic (cifra e versiona) + rclone (Google Drive).
# Mesmo modelo do backup do Portal do Paciente: programas em versão fixa, conferidos pelo SHA-256.
FROM debian:bookworm-slim

ARG RESTIC_VERSAO=0.18.0
ARG RESTIC_SHA256=98f6dd8bf5b59058d04bfd8dab58e196cc2a680666ccee90275a3b722374438e
ARG RCLONE_VERSAO=1.69.1
ARG RCLONE_SHA256=231841f8d8029ae6cfca932b601b3b50d0e2c3c2cb9da3166293f1c3eae7d79c

RUN set -eux; \
    apt-get update; apt-get install -y --no-install-recommends ca-certificates curl bzip2 unzip tzdata sqlite3; \
    cd /tmp; \
    curl -fsSLo restic.bz2 "https://github.com/restic/restic/releases/download/v${RESTIC_VERSAO}/restic_${RESTIC_VERSAO}_linux_amd64.bz2"; \
    echo "${RESTIC_SHA256}  restic.bz2" | sha256sum -c -; \
    bunzip2 restic.bz2; install -m 0755 restic /usr/local/bin/restic; \
    curl -fsSLo rclone.zip "https://github.com/rclone/rclone/releases/download/v${RCLONE_VERSAO}/rclone-v${RCLONE_VERSAO}-linux-amd64.zip"; \
    echo "${RCLONE_SHA256}  rclone.zip" | sha256sum -c -; \
    unzip -q rclone.zip; install -m 0755 "rclone-v${RCLONE_VERSAO}-linux-amd64/rclone" /usr/local/bin/rclone; \
    rm -rf /tmp/*; apt-get purge -y curl bzip2 unzip; apt-get autoremove -y; rm -rf /var/lib/apt/lists/*; \
    mkdir -p /backup && chown 1000:1000 /backup && chmod 700 /backup; \
    restic version; rclone version | head -1
COPY copia.sh /usr/local/bin/copia.sh
RUN chmod 755 /usr/local/bin/copia.sh
USER 1000:1000
ENV HOME=/tmp RESTIC_CACHE_DIR=/tmp/restic-cache RCLONE_CONFIG=/tmp/rclone.conf RCLONE_CACHE_DIR=/tmp/rclone-cache TZ=America/Bahia
CMD ["/usr/local/bin/copia.sh", "laco"]
