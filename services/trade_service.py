
from database.db_connection import get_connection


def add_trade(trade, user_id):

    connection = get_connection()

    if connection is None:
        raise Exception("Database connection failed")

    try:
        cursor = connection.cursor()

        if (
            trade.buyer_quantity == trade.seller_quantity
            and trade.buyer_price == trade.seller_price
        ):
            status = "MATCHED"
        else:
            status = "MISMATCHED"

        query = """
        INSERT INTO trades
        (
            buyer_name,
            seller_name,
            stock_name,
            buyer_quantity,
            seller_quantity,
            buyer_price,
            seller_price,
            trade_status,
            user_id
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING trade_id
        """

        values = (
            trade.buyer_name,
            trade.seller_name,
            trade.stock_name,
            trade.buyer_quantity,
            trade.seller_quantity,
            trade.buyer_price,
            trade.seller_price,
            status,
            user_id
        )

        cursor.execute(query, values)

        trade_id = cursor.fetchone()[0]

        connection.commit()

        print("Trade Added Successfully!")
        print("Trade ID:", trade_id)
        print("Trade Matching Status:", status)

        return trade_id

    except Exception:
        connection.rollback()
        raise

    finally:
        connection.close()


def update_settlement(trade_id):

    connection = get_connection()

    if connection is None:
        raise Exception("Database connection failed")

    try:
        cursor = connection.cursor()

        query = """
        UPDATE trades
        SET payment_status = 'COMPLETED',
            share_transfer_status = 'COMPLETED'
        WHERE trade_id = %s
        AND trade_status = 'MATCHED'
        """

        cursor.execute(query, (trade_id,))

        updated_rows = cursor.rowcount

        connection.commit()

        if updated_rows > 0:
            print("Settlement Completed Successfully!")
            return True

        print("Trade not found or Trade is MISMATCHED!")
        return False

    except Exception:
        connection.rollback()
        raise

    finally:
        connection.close()
