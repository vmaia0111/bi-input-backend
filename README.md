# Dockerização inicial do backend

Este diretório contém os artefatos mínimos para executar o backend no Docker,
separados por ambientes *dev* e *prod*.

## Estrutura

```
docker_setup/
├── backend/                    # seu código fonte (adicione via bind‑mount em dev)
├── Dockerfile                  # multi‑stage build
├── .dockerignore
├── docker-compose.yml          # base (prod/light)
├── docker-compose.dev.yml      # override para desenvolvimento
├── .env.example                # template de variáveis de ambiente
```

## Uso rápido

1. **Copie/cole** ou mova estes arquivos para a raiz do seu projeto (onde está `package.json`).
2. Renomeie `.env.example` para `.env` e ajuste as credenciais/hosts.
3. Para desenvolvimento com hot‑reload:

    ```bash
    docker compose -f docker-compose.yml -f docker-compose.dev.yml up
    ```

4. Para build de produção:

    ```bash
    docker compose build
    docker compose up -d
    ```

> Esses comandos publicam a porta `5000` do container para `5000` no host,
> mantendo a mesma URL que você já utiliza (`http://localhost:5000` ou
> `http://192.168.1.35:5000` dentro da LAN).

## Próximos passos

* Criar imagens para o **frontend** e para dependências (SQL Server, Redis, etc.).
* Adicionar um **Reverse Proxy** (Nginx) para expor HTTPS na LAN.
* Configurar **CI/CD** para buildar e publicar a imagem no seu registry.
* Escrever testes e rodar `npm test` na camada *deps* do Dockerfile.
* Monitorar com OpenTelemetry + Prometheus/Grafana.