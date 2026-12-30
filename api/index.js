// Entrada serverless (Vercel). ATENÇÃO: na Vercel o disco é temporário;
// use DATA_DIR=/tmp apenas para demonstração. Produção: Railway/Render/VPS
// com disco permanente (ver docs/DEPLOY.md).
process.env.DATA_DIR = process.env.DATA_DIR || '/tmp/ccaf-data';
module.exports = require('../server/index').createHandler();
