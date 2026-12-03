import { useContext } from 'react';
import { Link,NavLink } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext.jsx';
import StoreIcon from '../store/StoreIcon.jsx';
import './UserProfile.css';

export function AccountLayout({ title='Mi cuenta',children }) {
  const {user,logout}=useContext(AuthContext);
  const sections=[
    {to:'/pedidos',label:'Mis compras',icon:'wallet'},
    {to:'/perfil/datos',label:'Mis datos personales',icon:'user'},
    {to:'/favoritos',label:'Mis favoritos',icon:'heart'},
    {to:'/notificaciones',label:'Notificaciones',icon:'bell'},
  ];
  return <div className="store-shell account-page">
    <header className="account-header"><div className="account-avatar"><StoreIcon name="user" size={25}/></div>
      <div><h1>{title}</h1><p>Hola{user?.displayName?`, ${user.displayName}`:''}. Bienvenido a UniShop.</p></div>
    </header>
    <div className="account-layout">
      <nav className="account-nav" aria-label="Secciones de tu cuenta">
        {sections.map((section)=><NavLink to={section.to} key={section.to}>
          <StoreIcon name={section.icon} size={20}/><span>{section.label}</span><StoreIcon name="chevron" size={18}/>
        </NavLink>)}
        {user?.provider==='password'&&<Link to="/recuperar-contrasena" state={{email:user.email}}>
          <StoreIcon name="shield" size={20}/><span>Seguridad de mi cuenta</span><StoreIcon name="chevron" size={18}/>
        </Link>}
        <button type="button" className="account-signout" onClick={logout}>
          <StoreIcon name="logout" size={20}/><span>Cerrar sesión</span>
        </button>
      </nav>
      <div className="account-content">{children}</div>
    </div>
  </div>;
}
