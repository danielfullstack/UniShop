export function cartCheckoutAction(authenticated,checkoutState) {
  if(!authenticated) return {type:"login",label:"Inicia sesión para continuar con tu compra",to:"/login"};
  if(checkoutState==="enabled") return {type:"checkout",label:"Continuar a compra",to:"/checkout"};
  return {type:checkoutState};
}
