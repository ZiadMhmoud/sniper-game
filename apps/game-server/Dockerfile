# build context is the repository root: docker build -f apps/game-server/Dockerfile .
FROM rust:1-slim AS build
WORKDIR /repo
COPY packages/protocol/proto packages/protocol/proto
COPY apps/game-server apps/game-server
WORKDIR /repo/apps/game-server
RUN cargo build --release

FROM debian:bookworm-slim
COPY --from=build /repo/apps/game-server/target/release/game-server /usr/local/bin/game-server
USER nobody
EXPOSE 8080
CMD ["game-server"]
