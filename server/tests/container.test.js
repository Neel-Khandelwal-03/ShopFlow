/**
 * tests/container.test.js — Containerization & Docker Orchestration Integration Tests
 *
 * Validates:
 *   ✅ server/Dockerfile (multi-stage build, runner target, HEALTHCHECK, USER node/shopflow)
 *   ✅ client/Dockerfile (multi-stage build, deps, builder, runner target, HEALTHCHECK)
 *   ✅ docker-compose.yml service topology (postgres, redis, backend, worker, frontend)
 *   ✅ Health checks & service dependencies (condition: service_healthy)
 *   ✅ Volume strategy & isolated network definition
 */

'use strict';

const fs   = require('fs');
const path = require('path');

const rootDir   = path.join(__dirname, '../..');
const serverDir = path.join(__dirname, '..');

describe('Docker & Container Orchestration Verification', () => {

  // ──────────────────────────────────────────────
  // Backend Dockerfile & .dockerignore
  // ──────────────────────────────────────────────

  it('server/Dockerfile should exist and implement a multi-stage build with healthchecks', () => {
    const dockerfilePath = path.join(serverDir, 'Dockerfile');
    expect(fs.existsSync(dockerfilePath)).toBe(true);

    const content = fs.readFileSync(dockerfilePath, 'utf8');

    // Multi-stage verification
    expect(content).toContain('FROM node:20-alpine AS builder');
    expect(content).toContain('FROM node:20-alpine AS runner');

    // Security & Non-root user verification
    expect(content).toContain('shopflow');

    // Healthcheck verification
    expect(content).toContain('HEALTHCHECK');
    expect(content).toContain('http://localhost:5000/api/health');
  });

  it('server/.dockerignore should exist and exclude sensitive/unneeded files', () => {
    const ignorePath = path.join(serverDir, '.dockerignore');
    expect(fs.existsSync(ignorePath)).toBe(true);

    const content = fs.readFileSync(ignorePath, 'utf8');
    expect(content).toContain('node_modules');
    expect(content).toContain('.env');
  });

  // ──────────────────────────────────────────────
  // Frontend Dockerfile & .dockerignore
  // ──────────────────────────────────────────────

  it('client/Dockerfile should exist and implement multi-stage Next.js build', () => {
    const dockerfilePath = path.join(rootDir, 'client/Dockerfile');
    expect(fs.existsSync(dockerfilePath)).toBe(true);

    const content = fs.readFileSync(dockerfilePath, 'utf8');

    expect(content).toContain('FROM node:20-alpine AS deps');
    expect(content).toContain('FROM node:20-alpine AS builder');
    expect(content).toContain('FROM node:20-alpine AS runner');
    expect(content).toContain('HEALTHCHECK');
  });

  // ──────────────────────────────────────────────
  // docker-compose.yml Structure
  // ──────────────────────────────────────────────

  it('docker-compose.yml should orchestrate postgres, redis, backend, worker, and frontend', () => {
    const composePath = path.join(rootDir, 'docker-compose.yml');
    expect(fs.existsSync(composePath)).toBe(true);

    const content = fs.readFileSync(composePath, 'utf8');

    // Check services
    expect(content).toContain('postgres:');
    expect(content).toContain('redis:');
    expect(content).toContain('backend:');
    expect(content).toContain('worker:');
    expect(content).toContain('frontend:');

    // Check healthchecks and dependency conditions
    expect(content).toContain('service_healthy');
    expect(content).toContain('pg_isready');
    expect(content).toContain('redis-cli');

    // Check volume and network definitions
    expect(content).toContain('postgres_data:');
    expect(content).toContain('redis_data:');
    expect(content).toContain('shopflow_network:');
  });
});
