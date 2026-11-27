FROM node:22-alpine AS builder
WORKDIR /app

ARG VITE_API_BASE_URL=http://divulgacion.ine.gob.ve/api/v1
ARG VITE_FORM_SLUG=solicitud-ruralidad
ARG VITE_DPT_SHORT_CODE=LbSczxHwXc
ARG VITE_DPT_ROOT_ID=entity-c65f62ac-40ec-48fc-a6af-ec667b2bd48d
ARG VITE_BASE_PATH=/ruralidad/

ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_FORM_SLUG=$VITE_FORM_SLUG
ENV VITE_DPT_SHORT_CODE=$VITE_DPT_SHORT_CODE
ENV VITE_DPT_ROOT_ID=$VITE_DPT_ROOT_ID
ENV VITE_BASE_PATH=$VITE_BASE_PATH

COPY package.json package-lock.json* ./
COPY shared/package.json ./shared/
COPY plugin/frontend/package.json ./plugin/frontend/
COPY web-analista/package.json ./web-analista/

RUN npm ci || npm install

COPY shared ./shared
COPY web-analista ./web-analista

RUN npm run build:analista

FROM nginx:1.27-alpine
COPY web-analista/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/web-analista/dist /usr/share/nginx/html/ruralidad

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
