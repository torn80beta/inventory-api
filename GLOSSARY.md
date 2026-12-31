# Inventory

Tracks the stock of one small shop and the people who work with it.

## Language

**Worker**:
A person who works with the shop's stock and is known to the system. Each Worker is exactly one person; Workers are never shared.
_Avoid_: User, employee, account

**Role**:
The kind of work a Worker is trusted to do, such as Administrator or Storekeeper. Every Worker holds at least one Role and can hold several.
_Avoid_: Group, position

**Administrator**:
The Role of a Worker who registers other Workers and decides what they are allowed to do.
_Avoid_: Admin user, manager, owner

**Storekeeper**:
The Role of a Worker who handles the stock itself.
_Avoid_: Warehouse worker, stockman, clerk
