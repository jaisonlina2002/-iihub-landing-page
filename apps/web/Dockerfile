FROM node:20-alpine AS dev

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci --no-audit --no-fund

# Copy application code
COPY . .

# Next.js default port
EXPOSE 3000

# Run the Next.js dev server
CMD ["npm", "run", "dev"]
