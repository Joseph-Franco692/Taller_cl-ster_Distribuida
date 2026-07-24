# Repositorio de recursos con PocketBase y Docker Swarm

Proyecto didáctico para Windows y Docker Desktop. La aplicación almacena imágenes, documentos y objetos JSON en un PocketBase único. Después, la capa web se ejecuta con varias réplicas en un Swarm local de un solo nodo.

## Requisitos

- Windows 10 u 11.
- Docker Desktop iniciado con contenedores Linux.
- PowerShell o la terminal integrada de Visual Studio Code.

## Volumen compartido

Antes de iniciar, cree el volumen que usarán Compose y Swarm:

```powershell
docker volume create pocketbase_shared_data
```

Este volumen conserva la base SQLite y los archivos cargados en PocketBase.

## Etapa 1: Docker Compose

```powershell
docker compose up --build -d
```

- Aplicación: http://localhost:3000
- Panel PocketBase: http://localhost:8090/_/

Cree la colección `resources` siguiendo la guía Word.

## Etapa 2: Docker Swarm local

Detenga Compose sin eliminar el volumen:

```powershell
docker compose down
```

Construya las imágenes con los nombres usados por `stack.yml`:

```powershell
docker build -t pocketbase-storage-app:1.0 ./app
docker build --build-arg PB_VERSION=0.39.8 -t pocketbase-storage:0.39.8 ./pocketbase
```

Inicialice Swarm y despliegue la pila usando las imágenes locales:

```powershell
docker swarm init
docker stack deploy --resolve-image never -c stack.yml storage
```

Verifique:

```powershell
docker stack services storage
docker service ps storage_app
docker service ps storage_pocketbase
```

- `app`: 3 réplicas.
- `pocketbase`: 1 réplica.
- `pocketbase_shared_data`: volumen persistente usado en ambas etapas.

## Scripts opcionales

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\01-iniciar-compose.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\02-construir-imagenes.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\03-desplegar-swarm.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\04-verificar-swarm.ps1
```

La guía explica cada comando antes de usar los scripts.
