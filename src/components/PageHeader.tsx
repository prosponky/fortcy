export default function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="page-heading">
    <span>FORTCY</span>
    <h1>{title}</h1>
    <p>{subtitle}</p>
  </div>;
}
