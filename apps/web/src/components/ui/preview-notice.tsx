export function PreviewNotice({
  title = "演示环境",
  description = "收款请求用于演示，实际付款与结算待接入。",
}: { title?: string; description?: string }) {
  return (
    <p className="preview-notice" role="note">
      <strong className="block font-medium">{title}</strong>
      {description}
    </p>
  );
}
