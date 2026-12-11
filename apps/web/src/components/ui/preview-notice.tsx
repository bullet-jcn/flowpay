export function PreviewNotice({ title, description }: { title: string; description: string }) {
  return (
    <p className="preview-notice" role="note">
      <strong className="block font-medium">{title}</strong>
      {description}
    </p>
  );
}
