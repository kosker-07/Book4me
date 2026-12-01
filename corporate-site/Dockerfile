FROM nginx:alpine
COPY index.html ai-first-solutions.html site-header.css site-header.js theme.js /usr/share/nginx/html/
COPY bed4book-logo.png header-waves.svg header-unified.svg robots.txt sitemap.xml /usr/share/nginx/html/
COPY products/*.svg /usr/share/nginx/html/products/
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
