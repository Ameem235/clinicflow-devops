# Test runner image: official Playwright image (browsers + system libs) + pytest + Pylenium/Selenium.
FROM mcr.microsoft.com/playwright/python:v1.66.1-noble
WORKDIR /tests
COPY requirements.txt .
RUN pip install --no-cache-dir --break-system-packages -r requirements.txt
COPY . .
ENV BASE_URL=http://frontend:8080
ENTRYPOINT ["pytest"]
