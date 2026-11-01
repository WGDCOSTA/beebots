# Build dashboard/dist before this low-disk update.
ARG BASE_IMAGE=beebots-web:before-evidence-20261031
FROM ${BASE_IMAGE}
COPY dashboard/dist /srv/dashboard
