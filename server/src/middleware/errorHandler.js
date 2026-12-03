export function errorHandler(err, req, res, _next) {
  console.error('[OITMS Error]', err);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'File exceeds the 5 MB upload limit (FR-7.1).' });
  }
  const status = err.statusCode || 500;
  res.status(status).json({
    error: err.message || 'An unexpected server error occurred.',
  });
}
