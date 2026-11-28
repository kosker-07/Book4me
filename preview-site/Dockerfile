# Corporate-site preview (owner request 27 Nov 2026): serves the whole corporate-site/ folder of this branch.
# Never merged to base; the production site keeps corporate-site/Dockerfile.
FROM nginx:1.27-alpine
COPY corporate-site/ /usr/share/nginx/html/
RUN rm -f /usr/share/nginx/html/Dockerfile /usr/share/nginx/html/nginx.conf
COPY preview-site/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
