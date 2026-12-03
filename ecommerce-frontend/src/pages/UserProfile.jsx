import { useContext } from 'react';
import { Link } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext.jsx';
import StoreIcon from '../store/StoreIcon.jsx';
import { AccountLayout } from './AccountLayout.jsx';

export default function UserProfile() {
  const {user}=useContext(AuthContext);
  const links=[
    {to:'/pedidos',title:'Mis compras',description:'Consulta tus pedidos y su seguimiento.',icon:'wallet'},
    {to:'/perfil/datos',title:'Mis datos personales',description:'Revisa y actualiza tu información de contacto.',icon:'user'},
    {to:'/favoritos',title:'Mis favoritos',description:'Encuentra los productos que guardaste.',icon:'heart'},
    {to:'/notificaciones',title:'Notificaciones',description:'Consulta las actualizaciones de tus pedidos.',icon:'bell'},
  ];
  return <AccountLayout>
    <section className="account-welcome"><span className="account-eyebrow">Tu espacio personal</span>
      <h2>{user?.displayName||'Bienvenido a UniShop'}</h2>
      <p>Administra tu cuenta y revisa tus compras desde un solo lugar.</p>
    </section>
    <div className="account-shortcuts">{links.map((item)=><Link to={item.to} className="account-shortcut" key={item.to}>
      <span className="account-shortcut-icon"><StoreIcon name={item.icon}/></span>
      <span><strong>{item.title}</strong><small>{item.description}</small></span>
      <StoreIcon name="chevron" size={18}/>
    </Link>)}</div>
  </AccountLayout>;
}
