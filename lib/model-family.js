export function modelFamily(id) {
  const m = String(id || '').replace(/^[a-z]+:/, '').toLowerCase();
  if (/llama/.test(m)) return 'llama';
  if (/qwen/.test(m)) return 'qwen';
  if (/gemini/.test(m)) return 'gemini';
  if (/gpt|\bopenai\b/.test(m)) return 'openai';
  if (/mistral|mixtral/.test(m)) return 'mistral';
  if (/deepseek/.test(m)) return 'deepseek';
  if (/nemotron/.test(m)) return 'nemotron';
  return m.includes('/') ? m.split('/')[0] : '';
}
