#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

IMAGE_NAME="toy-story-media-control"
CONTAINER_NAME="toy-story-media-control"
DEFAULT_PORT="3000"

OS="$(uname -s)"

print_header() {
  echo "=== Toy Story Media Control ==="
  echo "Detected OS: $OS"
}

ensure_media_dirs() {
  if [ ! -d "музыка" ]; then
    mkdir -p "музыка"
  fi
  if [ ! -d "медиа" ]; then
    mkdir -p "медиа"
  fi
}

install_docker_linux() {
  if ! command -v apt-get >/dev/null 2>&1; then
    echo "Docker not found and apt-get is unavailable. Install Docker manually." >&2
    exit 1
  fi

  echo "Installing Docker (Linux)..."
  sudo apt-get update
  sudo apt-get install -y ca-certificates curl gnupg
  sudo install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  sudo chmod a+r /etc/apt/keyrings/docker.gpg

  echo \
    "deb [arch=\"$(dpkg --print-architecture)\" signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
    $(. /etc/os-release && echo \"$VERSION_CODENAME\") stable" | \
    sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

  sudo apt-get update
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
}

resolve_docker_cmd() {
  local docker_cmd="docker"
  if ! command -v docker >/dev/null 2>&1; then
    if [ "$OS" = "Darwin" ]; then
      echo "Docker is not installed. Please install Docker Desktop from https://www.docker.com/products/docker-desktop/" >&2
      exit 1
    fi
    install_docker_linux
  fi

  if ! docker info >/dev/null 2>&1; then
    if command -v sudo >/dev/null 2>&1; then
      docker_cmd="sudo docker"
    fi
  fi

  if ! $docker_cmd info >/dev/null 2>&1; then
    echo "Docker daemon is not running. Start Docker and try again." >&2
    exit 1
  fi

  echo "$docker_cmd"
}

get_local_ip() {
  if [ "$OS" = "Darwin" ]; then
    local default_if=""
    default_if=$(route -n get default 2>/dev/null | awk '/interface:/{print $2}')
    if [ -n "$default_if" ]; then
      ipconfig getifaddr "$default_if" 2>/dev/null || true
      return
    fi
    ipconfig getifaddr en0 2>/dev/null || true
    ipconfig getifaddr en1 2>/dev/null || true
  else
    hostname -I 2>/dev/null | awk '{print $1}'
  fi
}

run_docker() {
  local docker_cmd
  docker_cmd=$(resolve_docker_cmd)

  ensure_media_dirs

  read -r -p "Host port (default ${DEFAULT_PORT}): " port
  port=${port:-$DEFAULT_PORT}

  echo "Building Docker image..."
  $docker_cmd build -t "$IMAGE_NAME" .

  echo "Starting container..."
  $docker_cmd rm -f "$CONTAINER_NAME" 2>/dev/null || true
  $docker_cmd run -d \
    --name "$CONTAINER_NAME" \
    --restart unless-stopped \
    -p "$port":3000 \
    -v "$ROOT_DIR/музыка":/app/музыка:ro \
    -v "$ROOT_DIR/медиа":/app/медиа:ro \
    "$IMAGE_NAME"

  local ip
  ip=$(get_local_ip)

  echo "Done."
  echo "Local:   http://localhost:$port"
  if [ -n "$ip" ]; then
    echo "Network: http://$ip:$port"
  fi
  echo "Projector view: http://localhost:$port/projector.html"
}

run_local() {
  ensure_media_dirs

  if ! command -v node >/dev/null 2>&1; then
    if [ "$OS" != "Darwin" ] && command -v apt-get >/dev/null 2>&1; then
      echo "Node.js not found. Installing via apt-get..."
      sudo apt-get update
      sudo apt-get install -y nodejs npm
    else
      echo "Node.js is not installed. Please install Node.js (v18+) and try again." >&2
      exit 1
    fi
  fi

  if ! command -v npm >/dev/null 2>&1; then
    echo "npm is not available. Please install npm and try again." >&2
    exit 1
  fi

  if [ ! -d node_modules ]; then
    echo "Installing npm dependencies..."
    npm install
  fi

  read -r -p "Port (default ${DEFAULT_PORT}): " port
  port=${port:-$DEFAULT_PORT}

  local ip
  ip=$(get_local_ip)

  echo "Starting server..."
  echo "Local:   http://localhost:$port"
  if [ -n "$ip" ]; then
    echo "Network: http://$ip:$port"
  fi
  echo "Projector view: http://localhost:$port/projector.html"

  PORT="$port" npm start
}

manage_container() {
  local docker_cmd
  docker_cmd=$(resolve_docker_cmd)

  echo "Container: $CONTAINER_NAME"
  echo "1) Stop"
  echo "2) Restart"
  echo "3) Logs (tail 50)"
  read -r -p "Choose [1/2/3]: " action

  case "$action" in
    1)
      $docker_cmd stop "$CONTAINER_NAME"
      ;;
    2)
      $docker_cmd restart "$CONTAINER_NAME"
      ;;
    3)
      $docker_cmd logs --tail 50 "$CONTAINER_NAME"
      ;;
    *)
      echo "Invalid choice."
      exit 1
      ;;
  esac
}

print_header

echo "Choose a run mode:"
echo "1) Docker (recommended)"
echo "2) Local Node"
echo "3) Manage Docker container"
read -r -p "Selection [1/2/3]: " choice

case "$choice" in
  1)
    run_docker
    ;;
  2)
    run_local
    ;;
  3)
    manage_container
    ;;
  *)
    echo "Invalid selection."
    exit 1
    ;;
 esac
