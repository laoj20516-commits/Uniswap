# R5.62 simulation — Approval Robot unit tests only (not Nile / not true-device).
FROM node:22-bookworm-slim
WORKDIR /app
COPY automation/r562 ./automation/r562
COPY automation/r565 ./automation/r565
COPY automation/r566 ./automation/r566
CMD ["node", "--test", "automation/r562/tests/plan-check.test.mjs", "automation/r562/tests/robot.test.mjs"]
