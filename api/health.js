export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    status: 'ok',
    service: 'krikbuzz-live-api',
    runtime: 'vercel-function',
    timestamp: new Date().toISOString()
  });
}
