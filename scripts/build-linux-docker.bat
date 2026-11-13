@echo off
echo Building Linux packages via Docker (electronuserland/builder:wine)...
docker run --rm ^
  --volume "%cd%":/project ^
  --volume "%userprofile%\.cache\electron-builder":/root/.cache/electron-builder ^
  --workdir /project ^
  electronuserland/builder:wine ^
  /bin/bash -c "npm ci && npm run build:linux"

echo.
echo Packages created in dist\
dir /b dist\*.deb dist\*.AppImage 2>nul
