import Survey from './Survey.jsx';
import Admin from './Admin.jsx';

export default function App() {
  const isAdmin = window.location.pathname.startsWith('/admin');
  return isAdmin ? <Admin /> : <Survey />;
}
