FROM node:22-alpine

WORKDIR /app

# Спочатку лише файли залежностей: якщо код змінився, а залежності ні,
# Docker перевикористає кешований шар з node_modules
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 3000

# Перед стартом застосовуємо міграції, потім запускаємо сервер
CMD ["sh", "-c", "npx knex migrate:latest && node src/server.js"]
