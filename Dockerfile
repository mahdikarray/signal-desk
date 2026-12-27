FROM node:22-alpine
WORKDIR /app
COPY package.json server.mjs ./
COPY scripts ./scripts
COPY config ./config
COPY public ./public
RUN mkdir -p data/editions
ENV HOST=0.0.0.0
ENV PORT=4310
EXPOSE 4310
CMD ["node", "server.mjs"]
