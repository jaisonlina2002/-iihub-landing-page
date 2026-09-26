FROM node:20-alpine AS dev

WORKDIR /app

# Dependencies install seiyavum
COPY package*.json ./
RUN npm ci --no-audit --no-fund

# Application code copy seiyavum
COPY . .

# Next.js default port
EXPOSE 3000

# Next.js dev server run seiyavum
CMD ["npm", "run", "dev"]
