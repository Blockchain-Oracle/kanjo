import './guide.css';

export default function Layout({ children }: LayoutProps<'/docs'>) {
  return (
    <div className="guide">
      <a href="#guide-content" className="kj-skip">
        Skip to content
      </a>
      {children}
    </div>
  );
}
