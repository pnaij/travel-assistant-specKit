import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface Props {
  text: string;
}

/**
 * 把 assistant 的 Markdown 源文本安全渲染为对话气泡内容。
 * `react-markdown` 输出 React 元素而非 innerHTML，默认转义原始 HTML，避免 XSS。
 * Remark 不支持的安全内容（如原始 HTML 标签）会被丢弃或退化为文本。
 */
export default function MessageBody({ text }: Props) {
  return (
    <div className="prose prose-neutral dark:prose-invert max-w-none">
      <Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown>
    </div>
  );
}
