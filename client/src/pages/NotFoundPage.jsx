import { Link } from 'react-router';
import { FileQuestion, ArrowLeft } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';

export function NotFoundPage() {
  return (
    <Layout narrow>
      <div className="card empty-state" style={{ marginTop: 24 }}>
        <FileQuestion size={36} />
        <h1>Page not found</h1>
        <p className="muted">The page you are looking for does not exist or has been moved.</p>
        <Link to="/" className="btn btn-primary" style={{ marginTop: 8 }}>
          <ArrowLeft size={16} /> Back to Home
        </Link>
      </div>
    </Layout>
  );
}
