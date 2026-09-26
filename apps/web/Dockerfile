FROM node:20-alpine

WORKDIR /app

# Dependencies install seiyavum
COPY package*.json ./
RUN npm install

# Application code copy seiyavum
COPY . .

# Next.js default port
EXPOSE 3000

# Next.js dev server run seiyavum
CMD ["npm", "run", "dev"]