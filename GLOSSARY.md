# Inventory

Tracks the stock of one small shop and the people who work with it.

## Language

**Worker**:
A person who works with the shop's stock and is known to the system. Each Worker is exactly one person; Workers are never shared.
_Avoid_: User, employee, account

**Deactivated Worker**:
A Worker who no longer has access to the system but is still known to it, so the Movements they recorded stay under their name. They can be activated again.
_Avoid_: Deleted, blocked, disabled, former Worker

**Role**:
The kind of work a Worker is trusted to do, such as Administrator or Storekeeper. Every Worker holds at least one Role and can hold several.
_Avoid_: Group, position

**Administrator**:
The Role of a Worker who registers other Workers and decides what they are allowed to do.
_Avoid_: Admin user, manager, owner

**Storekeeper**:
The Role of a Worker who handles the stock itself.
_Avoid_: Warehouse worker, stockman, clerk

**Product**:
A kind of goods the shop keeps or used to keep, not an individual physical item.
_Avoid_: Item, good, article

**Deactivated Product**:
A Product the shop no longer keeps. It has no Stock and gets no new Movements, but keeps its SKU and its past Movements. It can be activated again.
_Avoid_: Deleted, archived, discontinued, inactive Product

**SKU**:
The code that identifies a Product, taken from the delivery note that accompanies the goods. No two Products share one.
_Avoid_: Article number, product code, barcode

**Unit**:
The measure in which quantities of a Product are counted, such as piece or kilogram.
_Avoid_: UOM, measure

**Movement**:
A recorded change in the Stock of one Product: a Receipt, an Issue or a Reversal. Once recorded, it never changes.
_Avoid_: Transaction, operation, stock change

**Receipt**:
A Movement that brings a quantity of a Product into the shop.
_Avoid_: Delivery, arrival, purchase

**Issue**:
A Movement that takes a quantity of a Product out of the shop for any reason, including a sale, damage or loss.
_Avoid_: Write-off, sale, shipment

**Reason**:
Why an Issue took goods out of the shop: sale, damage, loss or other. Every Issue has exactly one.
_Avoid_: Type, category, cause

**Reversal**:
A Movement that cancels the whole effect of one earlier Receipt or Issue that was recorded by mistake. A Movement is reversed at most once, and a Reversal cannot be reversed.
_Avoid_: Correction, adjustment, cancellation, return

**Stock**:
The quantity of a Product the shop has now, as the result of all its Movements. It is never negative.
_Avoid_: Balance, remainder, inventory level
