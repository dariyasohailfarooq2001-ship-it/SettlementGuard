
class Trade:

    def __init__(self, buyer_name, seller_name,
                 stock_name, buyer_quantity,
                 seller_quantity, buyer_price,
                 seller_price):

        self.buyer_name = buyer_name
        self.seller_name = seller_name
        self.stock_name = stock_name
        self.buyer_quantity = buyer_quantity
        self.seller_quantity = seller_quantity
        self.buyer_price = buyer_price
        self.seller_price = seller_price

    def calculate_amount(self):
        return self.buyer_quantity * self.buyer_price
