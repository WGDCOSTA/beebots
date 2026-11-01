# Low-disk update: use only when package.json and dependency lockfile are unchanged.
# Compile first with tsc -p tsconfig.build.json. Preserve the old runtime as the base.
ARG BASE_IMAGE=beebots-engine:before-evidence-20261031
FROM ${BASE_IMAGE}
COPY --chown=node:node dist /app/dist
