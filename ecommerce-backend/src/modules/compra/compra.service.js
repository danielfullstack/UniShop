import { createHash } from 'node:crypto';
import { withTransaction } from '../../db/transaction.js';
import { HttpError } from '../../shared/httpError.js';
import { createPurchaseRepository } from './compra.repository.js';

export const maxCartItems=60;
export const maxFavorites=200;
const cents=(value)=>{
    const [whole,fraction='']=value.split('.');
    return BigInt(whole)*100n+BigInt((fraction+'00').slice(0,2));
};
const decimal=(n)=>`${n/100n}.${String(n%100n).padStart(2,'0')}`;

export function quoteTotals(items) {
    return {
        items,
        cantidad:items.reduce((acc,item)=>acc+item.cantidad,0),
        subtotal:decimal(items.reduce((acc,item)=>acc+cents(item.subtotal),0n)),
        ahorro:decimal(items.reduce((acc,item)=>acc+cents(item.ahorro),0n)),
    };
}

const limit=()=>new HttpError(409,'CART_LIMIT','El carrito admite hasta 60 productos diferentes.');
const adjustment=(item)=>({id:item.id,solicitada:item.solicitada,cantidad:item.cantidad,motivo:item.motivo});

export function createPurchaseService(pool, commercialEnabled) {
    const repository=createPurchaseRepository(pool,commercialEnabled);
    const cart=async (repo,user)=>{
        const saved=await repo.readCart(user);
        return {version:saved.version,...quoteTotals(await repo.quote(saved.items))};
    };
    const modify=(user,work,{sync=false}={})=>withTransaction(pool,async (db)=>{
        const repo=createPurchaseRepository(db,commercialEnabled);
        if (sync) {
            try { await repo.verifySync(); }
            catch (error) {
                if (error.code==='42703') throw new HttpError(503,'CART_SYNC_DISABLED','La combinación aún no está habilitada.');
                throw error;
            }
        }
        const {id_carrito:id,version}=await repo.lockCart(user);
        return work(repo,id,version);
    });
    const checkVersion=(current,expected)=>{
        if (current!==expected) throw new HttpError(412,'CART_CHANGED','El carrito cambió. Actualiza antes de modificarlo.');
    };
    async function favorites(repo,user) {
        const ids=await repo.favoriteIds(user);
        const quotes=await repo.quote(ids.map((id)=>({id,cantidad:1})));
        const byId=new Map(quotes.map((row)=>[row.id,row]));
        return ids.map((id)=>byId.get(id));
    }
    return {
        quote:async (lines)=>quoteTotals(await repository.quote(lines)),
        cart:(user)=>cart(repository,user),
        put:(user,id,quantity,increment,version)=>modify(user,async (repo,cartId,lockedVersion)=>{
            if (!increment) checkVersion(lockedVersion,version);
            const current=await repo.readCart(user);
            const line=current.items.find((item)=>item.id===id);
            if (!line && current.items.length>=maxCartItems) throw limit();
            const [quoted]=await repo.quote([{id,cantidad:quantity+(increment ? line?.cantidad??0 : 0)}]);
            if (!quoted.cantidad) throw new HttpError(409,quoted.motivo,'El producto ya no está disponible.');
            await repo.putItems(cartId,[{id,cantidad:quoted.cantidad}]);
            if (line && quoted.cantidad<line.cantidad) await repo.clampPendingOrders(user,[{id,cantidad:quoted.cantidad}]);
            return {...await cart(repo,user),ajustes:quoted.motivo ? [adjustment(quoted)] : []};
        }),
        remove:(user,id,version)=>modify(user,async (repo,cartId,lockedVersion)=>{
            checkVersion(lockedVersion,version);
            await repo.removeItem(cartId,id);
            await repo.clampPendingOrders(user,[{id,cantidad:0}]);
            return cart(repo,user);
        }),
        clear:(user,version)=>modify(user,async (repo,cartId,lockedVersion)=>{
            checkVersion(lockedVersion,version);
            const saved=await repo.readCart(user);
            await repo.clear(cartId);
            await repo.clampPendingOrders(user,saved.items.map(({id})=>({id,cantidad:0})));
            return cart(repo,user);
        }),
        sync:(user,key,items)=>modify(user,async (repo,cartId)=>{
            const ledger=await repo.receiptLedger(cartId);
            const fingerprint=createHash('sha256').update(JSON.stringify([...items].sort((a,b)=>a.id-b.id))).digest('hex');
            const previous=ledger[key];
            if (previous) {
                if (previous.fingerprint!==fingerprint) throw new HttpError(409,'SYNC_KEY_REUSED','El identificador ya corresponde a otro carrito.');
                return {...await cart(repo,user),ajustes:previous.ajustes,repetida:true};
            }
            if (Object.keys(ledger).length>=512) throw new HttpError(409,'SYNC_RECEIPTS_LIMIT','Se alcanzó el límite de combinaciones para esta cuenta.');
            const current=new Map((await repo.readCart(user)).items.map((item)=>[item.id,item.cantidad]));
            const checked=await repo.quote(items.map((item)=>({id:item.id,cantidad:item.cantidad+(current.get(item.id)??0)})));
            const available=checked.filter((item)=>item.cantidad>0);
            for (const item of available) current.set(item.id,item.cantidad);
            for (const item of checked) if (!item.cantidad) current.delete(item.id);
            if (current.size>maxCartItems) throw limit();
            const discard=checked.filter((row)=>!row.cantidad).map((row)=>row.id);
            if (discard.length) await repo.removeItems(cartId,discard);
            await repo.putItems(cartId,available.map(({id,cantidad})=>({id,cantidad})));
            await repo.clampPendingOrders(user,checked.map(({id,cantidad})=>({id,cantidad})));
            const ajustes=checked.filter((item)=>item.motivo).map(adjustment);
            await repo.saveReceipt(cartId,key,{fingerprint,ajustes});
            return {...await cart(repo,user),ajustes,repetida:false};
        },{sync:true}),
        favorites:(user)=>favorites(repository,user),
        putFavorites:(user,ids)=>withTransaction(pool,async (db)=>{
            const repo=createPurchaseRepository(db,commercialEnabled);
            await repo.lockFavorites(user);
            const current=new Set(await repo.favoriteIds(user));
            const checked=await repo.quote(ids.map((id)=>({id,cantidad:1})));
            const available=checked.filter((item)=>item.producto!==null);
            for (const item of available) current.add(item.id);
            if (current.size>maxFavorites) throw new HttpError(409,'FAVORITES_LIMIT','Puedes guardar hasta 200 favoritos.');
            await repo.putFavorites(user,available.map((item)=>item.id));
            return {items:await favorites(repo,user),omitidos:checked.filter((item)=>!item.producto).map((item)=>item.id)};
        }),
        removeFavorite:(user,id)=>withTransaction(pool,async (db)=>{
            const repo=createPurchaseRepository(db,commercialEnabled);
            await repo.lockFavorites(user);
            await repo.removeFavorite(user,id);
            return favorites(repo,user);
        }),
    };
}
