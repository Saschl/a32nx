@echo off

set image="ghcr.io/flybywiresim/dev-env@sha256:28b1f55c047b9ec338c3d676a82225fe135b0b1061fa7993c03b9a75b5e470cd"
set envfile="%cd%\.env"

if not exist %envfile% (
    type nul > %envfile%
)

wslc run --rm -it -v "%cd%:/external" --env-file %envfile% %image% %*
