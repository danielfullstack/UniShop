import { useContext,useEffect,useState } from 'react';
import { AuthContext } from '../context/AuthContext.jsx';
import { AccountLayout } from './AccountLayout.jsx';

export default function UserProfileData() {
  const {user,updateUserProfile}=useContext(AuthContext);
  const [saving,setSaving]=useState(false);
  const [feedback,setFeedback]=useState(null);
  const [profile,setProfile]=useState({nombre:'',telefono:'',nombreEntrega:'',direccion:'',ciudad:''});
  useEffect(()=>{
    if(!user)return;
    setProfile({nombre:user.displayName||'',telefono:user.telefono||'',
      nombreEntrega:user.defaultAddress?.nombre||user.displayName||'',
      direccion:user.defaultAddress?.direccion||'',ciudad:user.defaultAddress?.ciudad||''});
  },[user]);
  function change(event) {
    setProfile((current)=>({...current,[event.target.name]:event.target.value}));
    setFeedback(null);
  }
  async function save(event) {
    event.preventDefault();setSaving(true);setFeedback(null);
    try {
      await updateUserProfile({displayName:profile.nombre.trim(),telefono:profile.telefono.trim(),defaultAddress:{
        nombre:profile.nombreEntrega.trim()||profile.nombre.trim(),telefono:profile.telefono.trim(),
        direccion:profile.direccion.trim(),ciudad:profile.ciudad.trim(),
      }});
      setFeedback({message:'Tus datos se actualizaron correctamente.',error:false});
    } catch(error) {
      setFeedback({message:error.message||'No se pudieron guardar los cambios.',error:true});
    } finally {setSaving(false);}
  }
  const input=(name,label,props={})=><label className="account-field">{label}
    <input name={name} value={profile[name]} onChange={change} {...props}/>
  </label>;
  return <AccountLayout title="Mis datos personales">
    <section className="account-panel"><div className="account-section-title"><div>
      <span className="account-eyebrow">Perfil</span><h2>Información de contacto</h2>
    </div></div>
    <form className="account-profile-form" onSubmit={save}>
      {input('nombre','Nombre completo',{required:true,maxLength:150,autoComplete:'name'})}
      <label className="account-field">Correo electrónico
        <input type="email" value={user?.email||''} readOnly autoComplete="email"/>
        <small>El correo se administra mediante tu cuenta de autenticación.</small>
      </label>
      {input('telefono','Teléfono',{type:'tel',maxLength:15,autoComplete:'tel',pattern:'[+0-9 \\-]{6,15}'})}
      <div className="account-form-divider"><h3>Datos para delivery</h3>
        <p>Se guardan en este navegador para completar futuras compras.</p></div>
      {input('nombreEntrega','Nombre de quien recibe',{maxLength:150,autoComplete:'shipping name'})}
      {input('direccion','Dirección',{maxLength:400,autoComplete:'street-address'})}
      {input('ciudad','Ciudad',{maxLength:100,autoComplete:'address-level2'})}
      <div className="account-form-actions"><button type="submit" className="store-button" disabled={saving}>
        {saving?'Guardando…':'Guardar cambios'}</button>
        {feedback&&<p role={feedback.error?'alert':'status'} className={feedback.error?'account-feedback account-feedback--error':'account-feedback'}>
          {feedback.message}<button type="button" aria-label="Cerrar aviso" onClick={()=>setFeedback(null)}>×</button>
        </p>}
      </div>
    </form></section>
  </AccountLayout>;
}
