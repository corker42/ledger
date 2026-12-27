import {t} from '../i18n';

const shortMonths = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const monthAbbr = (month: number) => t(month+'月', shortMonths[month-1]);
export const entryCount = (n: number) => t(n+' 笔', n+(n===1?' entry':' entries'));

const modelNotices: Record<string,string> = {
  '已连接，但模型没有正确识别预算问题。':'The model responded but missed the budget question.',
  '连接失败，请检查服务地址和网络。':'Connection failed. Check the address and network.',
  '没有得到可核对的分析范围，请换个问法。':'Could not verify the requested filters. Try rephrasing.',
  '请填写 HTTPS 地址，不含参数。仅本机 127.0.0.1 可用 HTTP。':'Enter an HTTPS address without parameters. HTTP is limited to 127.0.0.1.',
  '请填写服务端的模型 ID。':'Enter the model ID from your provider.',
  '本机 HTTP 模式不能携带密钥。':'Local HTTP does not allow API keys.',
  '请检查密钥格式。':'Check the API key format.',
  '请填写 DeepSeek API Key。':'Enter a DeepSeek API key.',
  '鉴权失败，请核对密钥和权限。':'Check your API key and permissions.',
  '接口额度不足。':'Insufficient API credit.',
  '请核对服务地址、模型 ID 和接口兼容性。':'Check the endpoint, model ID and API compatibility.',
  '接口限流或额度不足，请稍后再试。':'Rate limit or quota reached. Try again later.',
  '模型服务暂不可用。':'AI service unavailable.',
  '已取消本次提问。':'Question cancelled.',
  '模型响应超时。':'Model timed out.',
};

export const modelNotice = (message:string) =>
  t(message, modelNotices[message] ?? 'Could not process the question.');
